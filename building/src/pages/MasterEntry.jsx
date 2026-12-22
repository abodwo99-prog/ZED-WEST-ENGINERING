import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { PHASES } from '../lib/phases'
import { COST_CENTERS } from '../lib/cases'
import { uploadPhotos } from '../lib/bm'
import PhotoPicker from '../components/PhotoPicker'

const TYPES = [
  { k: 'sr', label: 'طلب خدمة' }, { k: 'leak', label: 'تسريب' }, { k: 'dlp', label: 'DLP' }, { k: 'pqa', label: 'PQA' },
  { k: 'quote', label: 'عرض سعر' }, { k: 'pay', label: 'طلب دفع' }, { k: 'tracker', label: 'تراكر' }, { k: 'todo', label: 'مهمة' },
]
const EMPTY = { type: 'sr', phase: '', building: '', unit: '', owner: '', customer_name: '', customer_phone: '', cost_center: '', amount: '', description: '' }

// استخراج بسيط من نص ملصوق (واتساب مثلا): مبنى + وحدة + نوع
function parsePaste(text, buildings) {
  const t = text.trim()
  const unit = (t.match(/[A-Za-z]{1,3}\d{0,2}[-–][A-Za-z]?\d+(?:[-–]\d+){0,3}/) || [])[0] || ''
  const building = buildings.find(b => new RegExp(`(^|[^A-Za-z0-9])${b}([^A-Za-z0-9]|$)`, 'i').test(t)) || buildings.find(b => unit && unit.toUpperCase().startsWith(b.toUpperCase())) || ''
  const type = /تسريب|مية|ميه|رشح|leak/i.test(t) ? 'leak' : /عرض سعر|quotation|quote/i.test(t) ? 'quote' : /دفع|فاتورة|invoice/i.test(t) ? 'pay' : 'sr'
  return { type, building, unit, description: t }
}

export function MasterForm() {
  const { user } = useAuth()
  const [f, setF] = useState(EMPTY)
  const [paste, setPaste] = useState('')
  const [staff, setStaff] = useState([])
  const [buildings, setBuildings] = useState([])
  const [photos, setPhotos] = useState([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    supabase.rpc('staff_list').then(({ data }) => setStaff(data || []))
    supabase.from('ppm_buildings').select('code').order('sort').then(({ data }) => setBuildings((data || []).map(b => b.code)))
  }, [])
  const s = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const t = f.type
  const needsBuilding = !['pay', 'todo'].includes(t)

  async function submit(e) {
    e.preventDefault(); setBusy(true); setMsg('')
    const base = { created_by: user?.id }
    let q, where
    if (['sr', 'leak', 'dlp', 'pqa'].includes(t)) {
      where = 'شاشة الحالات المناسبة'
      let urls = []
      if (photos.length) { try { urls = await uploadPhotos(photos, 'case') } catch (e2) { setBusy(false); setMsg('خطأ في رفع الصور: ' + (e2.message || e2)); return } }
      q = supabase.from('fm_cases').insert({ ...base, ...(urls.length ? { photos: urls } : {}), kind: t, customer_name: f.customer_name.trim() || null, customer_phone: f.customer_phone.trim() || null, description: f.description.trim(), phase: f.phase || null, building: f.building || null, unit: f.unit.trim() || null,
        owner: f.owner || null, cost_center: f.cost_center || null, priority: t === 'sr' ? 'medium' : null })
    } else if (t === 'quote') {
      where = 'عروض الأسعار'
      q = supabase.from('quotations').insert({ ...base, description: f.description.trim(), phase: f.phase || null, building: f.building || null, unit: f.unit.trim() || null,
        engineer: f.owner || null, cost_center: f.cost_center || null, contractor_cost_before: Number(f.amount || 0) })
    } else if (t === 'pay') {
      where = 'متابعة الدفع'
      q = supabase.from('pay_requests').insert({ ...base, description: f.description.trim(), cost_center: f.cost_center || null, amount_before: Number(f.amount || 0) })
    } else if (t === 'tracker') {
      where = 'التراكر'
      q = supabase.from('tracker_items').insert({ ...base, category: 'modification', title: f.description.trim().slice(0, 80), description: f.description.trim(), building: f.building || null,
        unit: f.unit.trim() || null, engineer: f.owner || null, amount_before: f.amount === '' ? null : Number(f.amount) })
    } else {
      where = 'المهام'
      q = supabase.from('todos').insert({ ...base, title: f.description.trim().slice(0, 120), owner: f.owner || null })
    }
    const { error } = await q
    setBusy(false)
    if (error) { setMsg('خطأ: ' + error.message); return }
    setMsg(`اتسجّل في: ${where}`); setF({ ...EMPTY, type: t }); setPhotos([])
  }
  return (
    <div>
      <div className="card card-pad" style={{ marginBottom: 12 }}>
        <b>لصق ذكي</b>
        <div className="muted" style={{ fontSize: 12, margin: '4px 0 8px' }}>الصق رسالة (واتساب مثلا) والنظام يفتح الفورم متعبّي بالمبنى والوحدة والنوع. راجعها وبعدين احفظ.</div>
        <textarea rows={3} value={paste} onChange={e => setPaste(e.target.value)} placeholder="الصق الرسالة هنا" />
        <button type="button" className="btn btn-ghost btn-sm" disabled={!paste.trim()} onClick={() => { setF(x => ({ ...x, ...parsePaste(paste, buildings) })); setPaste('') }}>حلّل وعبّي الفورم</button>
      </div>
      <form className="card card-pad" onSubmit={submit}>
        <div style={{ fontWeight: 800, marginBottom: 10 }}>إدخال موحد — اختار النوع والنظام يوديه مكانه</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
          <div className="field"><label>النوع</label><select value={t} onChange={s('type')}>{TYPES.map(x => <option key={x.k} value={x.k}>{x.label}</option>)}</select></div>
          {needsBuilding && <div className="field"><label>المرحلة</label><select value={f.phase} onChange={s('phase')}><option value="">— اختار —</option>{PHASES.map(p => <option key={p}>{p}</option>)}</select></div>}
          {needsBuilding && <div className="field"><label>رقم العمارة / المبنى</label><select required value={f.building} onChange={s('building')}><option value="">— اختار —</option>{buildings.map(b => <option key={b}>{b}</option>)}</select></div>}
          {needsBuilding && <div className="field"><label>رقم الوحدة</label><input value={f.unit} onChange={s('unit')} /></div>}
          <div className="field"><label>{t === 'quote' ? 'المهندس' : 'المسؤول'}</label><select value={f.owner} onChange={s('owner')}><option value="">— اختار —</option>{staff.map(x => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select></div>
          {['sr', 'leak', 'dlp', 'pqa'].includes(t) && <div className="field"><label>اسم العميل</label><input value={f.customer_name} onChange={s('customer_name')} /></div>}
          {['sr', 'leak', 'dlp', 'pqa'].includes(t) && <div className="field"><label>تليفون العميل</label><input type="tel" dir="ltr" value={f.customer_phone} onChange={s('customer_phone')} /></div>}
          {['leak', 'quote', 'pay', 'dlp', 'pqa'].includes(t) && <div className="field"><label>مركز التكلفة</label><select value={f.cost_center} onChange={s('cost_center')}><option value="">— اختار —</option>{COST_CENTERS.map(c => <option key={c}>{c}</option>)}</select></div>}
          {['quote', 'pay', 'tracker'].includes(t) && <div className="field"><label>المبلغ قبل الضريبة</label><input type="number" min="0" step="any" value={f.amount} onChange={s('amount')} /></div>}
        </div>
        <div className="field"><label>الوصف</label><textarea rows={3} required value={f.description} onChange={s('description')} /></div>
        {['sr', 'leak', 'dlp', 'pqa'].includes(t) && <PhotoPicker files={photos} onChange={setPhotos} label="صور (اختياري)" />}
        {msg && <div style={{ marginBottom: 8, color: msg.startsWith('خطأ') ? 'var(--danger, #e5484d)' : undefined }}>{msg}</div>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'بيتحفظ...' : 'حفظ'}</button>
      </form>
    </div>
  )
}

export function MasterPrint() {
  const [rows, setRows] = useState(null)
  useEffect(() => { supabase.rpc('master_list').then(({ data }) => setRows(data || [])) }, [])
  const fmt = v => (v == null ? '' : Number(v).toLocaleString('en-US'))
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <button className="btn btn-primary btn-sm" onClick={() => window.print()}>طباعة / PDF</button>
        <span className="muted" style={{ alignSelf: 'center', fontSize: 12 }}>{rows ? `${rows.length} بند مفتوح` : ''}</span>
      </div>
      {!rows && <div className="card card-pad muted">بيحمّل...</div>}
      {rows && (
        <div className="card card-pad" style={{ overflow: 'auto' }}>
          <table style={{ width: '100%', fontSize: 12, textAlign: 'start' }}>
            <thead><tr><th>النوع</th><th>الرقم</th><th>المبنى</th><th>الوحدة / المكان</th><th>الوصف</th><th>الحالة</th><th>من</th><th>المبلغ</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}><td>{r.type}</td><td>{r.ref}</td><td>{r.building}</td><td>{r.unit}</td><td>{String(r.descr || '').slice(0, 70)}</td><td>{r.status}</td><td dir="ltr">{String(r.since).slice(0, 10)}</td><td>{fmt(r.amount)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
