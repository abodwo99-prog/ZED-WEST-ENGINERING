import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { DISPATCH } from '../lib/roles'
import { COST_CENTERS } from '../lib/cases'
import Followups from '../components/Followups'

const STAGES = ['not_submitted', 'pr', 'po_draft', 'po_confirmed', 'invoiced', 'submitted', 'paid']
const STAGE_LABEL = { not_submitted: 'لم يُقدَّم', pr: 'طلب شراء (PR)', po_draft: 'أمر شراء مسودة', po_confirmed: 'أمر شراء مؤكد', invoiced: 'فاتورة', submitted: 'مُقدَّم للدفع', paid: 'مدفوع' }
const STAGE_DAYS = { not_submitted: 4, pr: 10, po_draft: 5, po_confirmed: 7, invoiced: 4, submitted: 14 }
const EMPTY = { engineer: '', description: '', party: '', cost_center: '', amount_before: '', pr_number: '', po_number: '', invoice_number: '', linked_ref: '', notes: '' }
const fmt = v => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })
const days = d => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86400000))

function PayCard({ p, canWork, isAdmin, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [edit, setEdit] = useState(false)
  const [f, setF] = useState({ pr_number: p.pr_number || '', po_number: p.po_number || '', invoice_number: p.invoice_number || '', notes: p.notes || '' })
  const idx = STAGES.indexOf(p.stage)
  const sla = STAGE_DAYS[p.stage]
  const d = days(p.stage_since)
  const late = sla && d > sla

  async function go(stage) {
    setBusy(true)
    const { error } = await supabase.from('pay_requests').update({ stage }).eq('id', p.id)
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }
  async function saveNums(e) {
    e.preventDefault(); setBusy(true)
    const { error } = await supabase.from('pay_requests').update({
      pr_number: f.pr_number.trim() || null, po_number: f.po_number.trim() || null,
      invoice_number: f.invoice_number.trim() || null, notes: f.notes.trim() || null,
    }).eq('id', p.id)
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    setEdit(false); onChanged()
  }
  async function remove() {
    if (!confirm('تمسح الطلب ده؟')) return
    const { error } = await supabase.from('pay_requests').delete().eq('id', p.id)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }
  const s = k => e => setF(x => ({ ...x, [k]: e.target.value }))

  return (
    <div className="card card-pad" style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800 }}>{`دفع #${p.ref_no}`} — {p.description}</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {late && <span className="badge postponed">{`متأخر في المرحلة: ${d} يوم`}</span>}
          <span className={'badge ' + (p.stage === 'paid' ? 'done' : 'pending')}>{STAGE_LABEL[p.stage]}</span>
        </div>
      </div>
      <div style={{ marginTop: 4 }}>
        قبل الضريبة: <b>{fmt(p.amount_before)}</b> — بعد الضريبة 14%: <b>{fmt(p.amount_after)}</b>
      </div>
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        {p.party ? `الجهة: ${p.party}` : ''}{p.cost_center ? ` — ${p.cost_center}` : ''}{p.linked_ref ? ` — مرجع: ${p.linked_ref}` : ''}
        {p.pr_number ? ` — PR: ${p.pr_number}` : ''}{p.po_number ? ` — PO: ${p.po_number}` : ''}{p.invoice_number ? ` — فاتورة: ${p.invoice_number}` : ''}
        {p.notes ? ` — ${p.notes}` : ''}
      </div>
      {canWork && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {idx < STAGES.length - 1 && <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => go(STAGES[idx + 1])}>{`← ${STAGE_LABEL[STAGES[idx + 1]]}`}</button>}
          {idx > 0 && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => go(STAGES[idx - 1])}>رجوع مرحلة</button>}
          <button className="btn btn-ghost btn-sm" onClick={() => setEdit(!edit)}>أرقام ومرجع</button>
          {isAdmin && <button className="btn btn-ghost btn-sm" onClick={remove}>حذف</button>}
        </div>
      )}
      {edit && (
        <form onSubmit={saveNums} style={{ marginTop: 10, borderTop: '1px solid rgba(var(--fg),.12)', paddingTop: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10 }}>
            <div className="field"><label>رقم PR</label><input value={f.pr_number} onChange={s('pr_number')} /></div>
            <div className="field"><label>رقم PO</label><input value={f.po_number} onChange={s('po_number')} /></div>
            <div className="field"><label>رقم الفاتورة</label><input value={f.invoice_number} onChange={s('invoice_number')} /></div>
          </div>
          <div className="field"><label>ملاحظات</label><input value={f.notes} onChange={s('notes')} /></div>
          <button className="btn btn-primary btn-sm" disabled={busy}>حفظ</button>
        </form>
      )}
      <Followups refType="pay" refId={p.id} label={`دفع #${p.ref_no}`} />
    </div>
  )
}

export default function Payments() {
  const { role, user } = useAuth()
  const canWork = DISPATCH.includes(role)
  const [staff, setStaff] = useState([])
  const [fPaid, setFPaid] = useState('')
  const [fSub, setFSub] = useState('')
  const [fEng, setFEng] = useState('')
  const [fCc, setFCc] = useState('')
  const [fPeriod, setFPeriod] = useState('')
  const [rows, setRows] = useState([])
  const [form, setForm] = useState(null)
  const [stage, setStage] = useState('')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function load() {
    const { data } = await supabase.from('pay_requests').select('*').order('created_at', { ascending: false }).limit(500)
    setRows(data || [])
  }
  useEffect(() => { load(); supabase.rpc('staff_list').then(({ data }) => setStaff(data || [])) }, [])

  const byStage = useMemo(() => Object.fromEntries(STAGES.map(st => {
    const r = rows.filter(x => x.stage === st)
    return [st, { n: r.length, sum: r.reduce((a, x) => a + Number(x.amount_after), 0) }]
  })), [rows])
  const paid = byStage.paid
  const outstanding = rows.filter(r => r.stage !== 'paid').reduce((a, x) => a + Number(x.amount_after), 0)
  const since = fPeriod ? Date.now() - Number(fPeriod) * 864e5 : 0
  const shown = rows.filter(r => (!stage || r.stage === stage) &&
    (!fPaid || (fPaid === 'paid' ? r.stage === 'paid' : r.stage !== 'paid')) &&
    (!fSub || (fSub === 'yes' ? ['submitted', 'paid'].includes(r.stage) : !['submitted', 'paid'].includes(r.stage))) &&
    (!fEng || r.engineer === fEng) && (!fCc || r.cost_center === fCc) && (!since || new Date(r.created_at).getTime() >= since) &&
    (!q || [r.description, r.party, r.pr_number, r.po_number, r.invoice_number, r.linked_ref].some(x => (x || '').includes(q)) || String(r.ref_no) === q))

  const s = k => e => setForm(f => ({ ...f, [k]: e.target.value }))
  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    const { error } = await supabase.from('pay_requests').insert({
      description: form.description.trim(), party: form.party.trim() || null, cost_center: form.cost_center || null,
      engineer: form.engineer || null, amount_before: Number(form.amount_before), pr_number: form.pr_number.trim() || null, po_number: form.po_number.trim() || null,
      invoice_number: form.invoice_number.trim() || null, linked_ref: form.linked_ref.trim() || null, notes: form.notes.trim() || null, created_by: user?.id,
    })
    setBusy(false)
    if (error) { setErr('خطأ: ' + error.message); return }
    setForm(null); load()
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <span className="badge pending">{`لسه مدفعش: ${fmt(outstanding)} ج.م`}</span>
        <span className="badge done">{`مدفوع: ${fmt(paid.sum)} ج.م`}</span>
        <span className="muted" style={{ fontSize: 12, alignSelf: 'center' }}>كل المبالغ بعد الضريبة 14%</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8, marginBottom: 12 }}>
        {STAGES.map(st => (
          <button key={st} type="button" className="card card-pad" onClick={() => setStage(stage === st ? '' : st)}
            style={{ textAlign: 'center', cursor: 'pointer', outline: stage === st ? '2px solid var(--accent)' : 'none' }}>
            <div style={{ fontSize: 12 }}>{STAGE_LABEL[st]}</div>
            <div style={{ fontWeight: 800, fontSize: 20 }}>{byStage[st].n}</div>
            <div className="muted" style={{ fontSize: 11 }}>{fmt(byStage[st].sum)}</div>
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <select value={fPaid} onChange={e => setFPaid(e.target.value)} style={{ width: 130 }}><option value="">مدفوع وغير مدفوع</option><option value="paid">مدفوع</option><option value="unpaid">غير مدفوع</option></select>
        <select value={fSub} onChange={e => setFSub(e.target.value)} style={{ width: 130 }}><option value="">مُقدَّم وغير مُقدَّم</option><option value="yes">مُقدَّم</option><option value="no">لم يُقدَّم</option></select>
        <select value={fEng} onChange={e => setFEng(e.target.value)} style={{ width: 140 }}><option value="">كل المهندسين</option>{staff.map(x => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select>
        <select value={fCc} onChange={e => setFCc(e.target.value)} style={{ width: 150 }}><option value="">كل مراكز التكلفة</option>{COST_CENTERS.map(c => <option key={c}>{c}</option>)}</select>
        <select value={fPeriod} onChange={e => setFPeriod(e.target.value)} style={{ width: 120 }}><option value="">كل الفترات</option><option value="30">آخر 30 يوم</option><option value="90">آخر 90 يوم</option><option value="365">آخر سنة</option></select>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="بحث: بيان / PR / PO / فاتورة" style={{ maxWidth: 220 }} />
      </div>
      {canWork && !form && <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={() => setForm(EMPTY)}>+ طلب دفع جديد</button>}
      {form && (
        <form className="card card-pad" onSubmit={submit} style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>طلب دفع جديد</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            <div className="field"><label>الجهة (مقاول / مورد)</label><input value={form.party} onChange={s('party')} /></div>
            <div className="field"><label>المهندس</label><select value={form.engineer} onChange={s('engineer')}><option value="">— اختار —</option>{staff.map(x => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select></div>
            <div className="field"><label>المبلغ قبل الضريبة</label><input type="number" min="0" step="any" required value={form.amount_before} onChange={s('amount_before')} /></div>
            <div className="field"><label>مركز التكلفة</label>
              <select value={form.cost_center} onChange={s('cost_center')}><option value="">— اختار —</option>{COST_CENTERS.map(c => <option key={c}>{c}</option>)}</select></div>
            <div className="field"><label>مرجع (أمر شغل / شغلانة / مبنى)</label><input value={form.linked_ref} onChange={s('linked_ref')} /></div>
            <div className="field"><label>رقم PR</label><input value={form.pr_number} onChange={s('pr_number')} /></div>
            <div className="field"><label>رقم PO</label><input value={form.po_number} onChange={s('po_number')} /></div>
            <div className="field"><label>رقم الفاتورة</label><input value={form.invoice_number} onChange={s('invoice_number')} /></div>
          </div>
          <div className="field"><label>البيان</label><textarea rows={2} required value={form.description} onChange={s('description')} /></div>
          <div className="field"><label>ملاحظات</label><input value={form.notes} onChange={s('notes')} /></div>
          {err && <div style={{ color: 'var(--danger, #e5484d)', marginBottom: 8 }}>{err}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-primary" disabled={busy}>{busy ? 'بيتحفظ...' : 'حفظ'}</button>
            <button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>إلغاء</button>
          </div>
        </form>
      )}

      {shown.length === 0 && <div className="card card-pad muted">مفيش طلبات دفع</div>}
      {shown.map(p => <PayCard key={p.id} p={p} canWork={canWork} isAdmin={role === 'admin'} onChanged={load} />)}
    </div>
  )
}
