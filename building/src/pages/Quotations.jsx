import React, { useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { WORKERS } from '../lib/roles'
import { PHASES } from '../lib/phases'
import { COST_CENTERS } from '../lib/cases'
import Followups from '../components/Followups'

const STAGES = ['request', 'quoted', 'approved', 'pr', 'po_draft', 'po_confirmed', 'executing', 'invoiced', 'paid']
const LABEL = { request: 'طلب', quoted: 'عرض مُقدَّم', approved: 'موافقة', pr: 'طلب شراء (PR)', po_draft: 'أمر شراء مسودة', po_confirmed: 'أمر شراء مؤكد', executing: 'تنفيذ', invoiced: 'فاتورة', paid: 'مدفوع', cancelled: 'ملغي' }
const CATS = ['مدني', 'كهرباء', 'سباكة', 'نجارة', 'دهانات', 'تكييف', 'أخرى']
const EMPTY = { phase: '', building: '', unit: '', description: '', category: '', cost_center: '', engineer: '', contractor_id: '', contractor_cost_before: '', revenue_pct: '0', notes: '' }
const fmt = v => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })
const days = d => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86400000))

function QCard({ q, staff, contractors, canWork, isAdmin, onChanged }) {
  const [edit, setEdit] = useState(false)
  const [f, setF] = useState({ quotation_date: q.quotation_date || '', approval_date: q.approval_date || '', pr_number: q.pr_number || '', draft_po_number: q.draft_po_number || '',
    confirmed_po_number: q.confirmed_po_number || '', confirmed_po_date: q.confirmed_po_date || '', execution_status: q.execution_status || '',
    contractor_invoice_number: q.contractor_invoice_number || '', opm_invoice_reference: q.opm_invoice_reference || '',
    contractor_cost_before: q.contractor_cost_before, revenue_pct: q.revenue_pct, notes: q.notes || '' })
  const [busy, setBusy] = useState(false)
  const idx = STAGES.indexOf(q.stage)
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const eng = staff.find(s => s.id === q.engineer)?.full_name
  const con = contractors.find(c => c.id === q.contractor_id)?.name

  async function patch(body) {
    setBusy(true)
    const { error } = await supabase.from('quotations').update(body).eq('id', q.id)
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return false }
    onChanged(); return true
  }
  async function save(e) {
    e.preventDefault()
    const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v === '' ? null : v]))
    body.contractor_cost_before = Number(f.contractor_cost_before || 0); body.revenue_pct = Number(f.revenue_pct || 0)
    if (await patch(body)) setEdit(false)
  }
  async function remove() {
    if (!confirm('تمسح العرض ده؟')) return
    const { error } = await supabase.from('quotations').delete().eq('id', q.id)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }
  return (
    <div className="card card-pad" style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800 }}>{`عرض #${q.q_no} — ${q.description}`}</div>
        <div style={{ display: 'flex', gap: 6 }}>
          {!['paid', 'cancelled'].includes(q.stage) && days(q.stage_since) > 7 && <span className="badge postponed">{`واقف من ${days(q.stage_since)} يوم`}</span>}
          <span className={'badge ' + (q.stage === 'paid' ? 'done' : 'pending')}>{LABEL[q.stage]}</span>
        </div>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        {[q.phase, q.building && `مبنى ${q.building}`, q.unit && `وحدة ${q.unit}`, q.category, q.cost_center, eng && `المهندس: ${eng}`, con && `المقاول: ${con}`].filter(Boolean).join(' — ')}
      </div>
      <div style={{ marginTop: 6, fontSize: 13 }}>
        {`تكلفة المقاول قبل الضريبة: ${fmt(q.contractor_cost_before)} — بعدها: ${fmt(q.contractor_cost_after)} — سعر OPM قبل: ${fmt(q.opm_price_before)} — بعد: ${fmt(q.opm_price_after)}`}
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        {[q.pr_number && `PR: ${q.pr_number}`, q.draft_po_number && `PO مسودة: ${q.draft_po_number}`, q.confirmed_po_number && `PO مؤكد: ${q.confirmed_po_number}`,
          q.contractor_invoice_number && `فاتورة المقاول: ${q.contractor_invoice_number}`, q.opm_invoice_reference && `فاتورة OPM: ${q.opm_invoice_reference}`].filter(Boolean).join(' — ')}
      </div>
      {canWork && q.stage !== 'cancelled' && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {idx >= 0 && idx < STAGES.length - 1 && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => patch({ stage: STAGES[idx + 1] })}>{`← ${LABEL[STAGES[idx + 1]]}`}</button>}
          {idx > 0 && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => patch({ stage: STAGES[idx - 1] })}>رجوع مرحلة</button>}
          <button className="btn btn-ghost btn-sm" onClick={() => setEdit(!edit)}>تفاصيل وأرقام</button>
          {q.stage !== 'paid' && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => confirm('تلغي العرض؟') && patch({ stage: 'cancelled' })}>إلغاء العرض</button>}
          {isAdmin && <button className="btn btn-ghost btn-sm" onClick={remove}>حذف</button>}
        </div>
      )}
      {edit && (
        <form onSubmit={save} style={{ marginTop: 10, borderTop: '1px solid rgba(var(--fg),.12)', paddingTop: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10 }}>
            <div className="field"><label>تاريخ العرض</label><input type="date" value={f.quotation_date} onChange={set('quotation_date')} /></div>
            <div className="field"><label>تاريخ الموافقة</label><input type="date" value={f.approval_date} onChange={set('approval_date')} /></div>
            <div className="field"><label>رقم PR</label><input value={f.pr_number} onChange={set('pr_number')} /></div>
            <div className="field"><label>رقم PO مسودة</label><input value={f.draft_po_number} onChange={set('draft_po_number')} /></div>
            <div className="field"><label>رقم PO مؤكد</label><input value={f.confirmed_po_number} onChange={set('confirmed_po_number')} /></div>
            <div className="field"><label>تاريخ PO المؤكد</label><input type="date" value={f.confirmed_po_date} onChange={set('confirmed_po_date')} /></div>
            <div className="field"><label>حالة التنفيذ</label><input value={f.execution_status} onChange={set('execution_status')} /></div>
            <div className="field"><label>رقم فاتورة المقاول</label><input value={f.contractor_invoice_number} onChange={set('contractor_invoice_number')} /></div>
            <div className="field"><label>مرجع فاتورة OPM</label><input value={f.opm_invoice_reference} onChange={set('opm_invoice_reference')} /></div>
            <div className="field"><label>تكلفة المقاول قبل الضريبة</label><input type="number" min="0" step="any" value={f.contractor_cost_before} onChange={set('contractor_cost_before')} /></div>
            <div className="field"><label>نسبة الربح %</label><input type="number" step="any" value={f.revenue_pct} onChange={set('revenue_pct')} /></div>
          </div>
          <div className="field"><label>ملاحظات</label><input value={f.notes} onChange={set('notes')} /></div>
          <button className="btn btn-primary btn-sm" disabled={busy}>حفظ</button>
        </form>
      )}
      <Followups refType="quote" refId={q.id} label={`عرض #${q.q_no}`} />
    </div>
  )
}

export default function Quotations() {
  const { role, user } = useAuth()
  const canWork = WORKERS.includes(role)
  const [rows, setRows] = useState([])
  const [staff, setStaff] = useState([])
  const [contractors, setContractors] = useState([])
  const [buildings, setBuildings] = useState([])
  const [form, setForm] = useState(null)
  const [stage, setStage] = useState('')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function load() {
    const { data } = await supabase.from('quotations').select('*').order('created_at', { ascending: false }).limit(500)
    setRows(data || [])
  }
  useEffect(() => {
    load()
    supabase.rpc('staff_list').then(({ data }) => setStaff(data || []))
    supabase.from('contractors').select('id, name, active').order('name').then(({ data }) => setContractors(data || []))
    supabase.from('ppm_buildings').select('code').order('sort').then(({ data }) => setBuildings((data || []).map(b => b.code)))
  }, [])
  const s = k => e => setForm(f => ({ ...f, [k]: e.target.value }))
  const shown = rows.filter(r => (!stage || r.stage === stage) && (!q || [r.description, r.unit, r.building, r.pr_number, r.confirmed_po_number].some(x => (x || '').includes(q)) || String(r.q_no) === q))
  const counts = Object.fromEntries(STAGES.map(st => [st, rows.filter(r => r.stage === st).length]))

  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    const { error } = await supabase.from('quotations').insert({
      phase: form.phase || null, building: form.building || null, unit: form.unit.trim() || null, description: form.description.trim(),
      category: form.category || null, cost_center: form.cost_center || null, engineer: form.engineer || null, contractor_id: form.contractor_id || null,
      contractor_cost_before: Number(form.contractor_cost_before || 0), revenue_pct: Number(form.revenue_pct || 0), notes: form.notes.trim() || null, created_by: user?.id,
    })
    setBusy(false)
    if (error) { setErr('خطأ: ' + error.message); return }
    setForm(null); load()
  }
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 8, marginBottom: 12 }}>
        {STAGES.map(st => (
          <button key={st} type="button" className="card card-pad" onClick={() => setStage(stage === st ? '' : st)} style={{ textAlign: 'center', cursor: 'pointer', outline: stage === st ? '2px solid var(--accent)' : 'none' }}>
            <div style={{ fontSize: 12 }}>{LABEL[st]}</div><div style={{ fontWeight: 800, fontSize: 20 }}>{counts[st]}</div>
          </button>
        ))}
      </div>
      {canWork && !form && <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={() => setForm(EMPTY)}>+ طلب عرض سعر جديد</button>}
      {form && (
        <form className="card card-pad" onSubmit={submit} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>طلب عرض سعر جديد</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            <div className="field"><label>المرحلة</label><select value={form.phase} onChange={s('phase')}><option value="">— اختار —</option>{PHASES.map(p => <option key={p}>{p}</option>)}</select></div>
            <div className="field"><label>رقم العمارة / المبنى</label><select required value={form.building} onChange={s('building')}><option value="">— اختار —</option>{buildings.map(b => <option key={b}>{b}</option>)}</select></div>
            <div className="field"><label>رقم الوحدة</label><input value={form.unit} onChange={s('unit')} /></div>
            <div className="field"><label>التصنيف</label><select value={form.category} onChange={s('category')}><option value="">— اختار —</option>{CATS.map(c => <option key={c}>{c}</option>)}</select></div>
            <div className="field"><label>مركز التكلفة</label><select value={form.cost_center} onChange={s('cost_center')}><option value="">— اختار —</option>{COST_CENTERS.map(c => <option key={c}>{c}</option>)}</select></div>
            <div className="field"><label>المهندس</label><select value={form.engineer} onChange={s('engineer')}><option value="">— اختار —</option>{staff.map(x => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select></div>
            <div className="field"><label>المقاول</label><select value={form.contractor_id} onChange={s('contractor_id')}><option value="">— اختار —</option>{contractors.filter(c => c.active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div className="field"><label>تكلفة المقاول قبل الضريبة (لو معروفة)</label><input type="number" min="0" step="any" value={form.contractor_cost_before} onChange={s('contractor_cost_before')} /></div>
            <div className="field"><label>نسبة الربح %</label><input type="number" step="any" value={form.revenue_pct} onChange={s('revenue_pct')} /></div>
          </div>
          <div className="field"><label>الوصف</label><textarea rows={2} required value={form.description} onChange={s('description')} /></div>
          <div className="field"><label>ملاحظات</label><input value={form.notes} onChange={s('notes')} /></div>
          {err && <div style={{ color: 'var(--danger, #e5484d)', marginBottom: 8 }}>{err}</div>}
          <div style={{ display: 'flex', gap: 8 }}><button className="btn btn-primary" disabled={busy}>{busy ? 'بيتحفظ...' : 'حفظ'}</button><button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>إلغاء</button></div>
        </form>
      )}
      <div style={{ marginBottom: 10 }}><input value={q} onChange={e => setQ(e.target.value)} placeholder="بحث: وصف / وحدة / مبنى / PR / PO / رقم" style={{ maxWidth: 300 }} /></div>
      {shown.length === 0 && <div className="card card-pad muted">مفيش عروض أسعار</div>}
      {shown.map(x => <QCard key={x.id} q={x} staff={staff} contractors={contractors} canWork={canWork} isAdmin={role === 'admin'} onChanged={load} />)}
    </div>
  )
}
