import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { WORKERS } from '../lib/roles'
import Followups from '../components/Followups'

const CAT = { modification: 'تعديلات', compensation: 'تعويضات', cho: 'CHO', finance: 'مالية' }
const ST = { open: 'مفتوح', in_progress: 'شغال', waiting: 'منتظر', done: 'تم', closed: 'مقفول' }
const EMPTY = { category: 'modification', building: '', unit: '', title: '', description: '', engineer: '', amount_before: '', po_number: '', pr_number: '', invoice_number: '', notes: '' }
const fmt = v => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })

function TCard({ t, staff, canWork, isAdmin, onChanged }) {
  const [busy, setBusy] = useState(false)
  const eng = staff.find(s => s.id === t.engineer)?.full_name
  async function patch(body) {
    setBusy(true)
    const { error } = await supabase.from('tracker_items').update(body).eq('id', t.id)
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }
  async function remove() {
    if (!confirm('تمسح البند ده؟')) return
    const { error } = await supabase.from('tracker_items').delete().eq('id', t.id)
    if (error) { alert('خطأ: ' + error.message); return }
    onChanged()
  }
  const poDue = t.po_number && t.po_last_email_at && (Date.now() - new Date(t.po_last_email_at).getTime()) / 86400000 >= t.po_reminder_days
  return (
    <div className="card card-pad" style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontWeight: 800 }}>{`#${t.t_no} — ${CAT[t.category]} — ${t.title}`}</div>
        <div style={{ display: 'flex', gap: 6 }}>
          {poDue && <span className="badge postponed">محتاج تذكير PO بالإيميل</span>}
          {t.paid && <span className="badge done">مدفوع</span>}
          <span className={'badge ' + (['done', 'closed'].includes(t.status) ? 'done' : 'pending')}>{ST[t.status]}</span>
        </div>
      </div>
      {t.description && <div style={{ marginTop: 4 }}>{t.description}</div>}
      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
        {[t.building && `مبنى ${t.building}`, t.unit && `وحدة ${t.unit}`, eng && `المهندس: ${eng}`, t.amount_before != null && `المبلغ قبل الضريبة: ${fmt(t.amount_before)} — بعدها: ${fmt(t.amount_after)}`,
          t.pr_number && `PR: ${t.pr_number}`, t.po_number && `PO: ${t.po_number}`, t.invoice_number && `فاتورة: ${t.invoice_number}`, t.submitted && 'اتقدّم', t.notes].filter(Boolean).join(' — ')}
      </div>
      {canWork && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          <select value={t.status} disabled={busy} onChange={e => patch({ status: e.target.value })} style={{ width: 130 }}>{Object.keys(ST).map(k => <option key={k} value={k}>{ST[k]}</option>)}</select>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => patch({ submitted: !t.submitted })}>{t.submitted ? 'إلغاء التقديم' : 'تم التقديم'}</button>
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => patch({ paid: !t.paid })}>{t.paid ? 'إلغاء الدفع' : 'تم الدفع'}</button>
          {t.po_number && <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => patch({ po_last_email_at: new Date().toISOString().slice(0, 10) })}>اتبعت إيميل PO النهارده</button>}
          {isAdmin && <button className="btn btn-ghost btn-sm" onClick={remove}>حذف</button>}
        </div>
      )}
      <Followups refType="tracker" refId={t.id} label={`تراكر #${t.t_no}`} />
    </div>
  )
}

export default function Tracker() {
  const { role, user } = useAuth()
  const canWork = WORKERS.includes(role)
  const [rows, setRows] = useState([])
  const [staff, setStaff] = useState([])
  const [buildings, setBuildings] = useState([])
  const [form, setForm] = useState(null)
  const [cat, setCat] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function load() {
    const { data } = await supabase.from('tracker_items').select('*').order('created_at', { ascending: false }).limit(500)
    setRows(data || [])
  }
  useEffect(() => {
    load()
    supabase.rpc('staff_list').then(({ data }) => setStaff(data || []))
    supabase.from('ppm_buildings').select('code').order('sort').then(({ data }) => setBuildings((data || []).map(b => b.code)))
  }, [])
  const s = k => e => setForm(f => ({ ...f, [k]: e.target.value }))
  const summary = useMemo(() => Object.keys(CAT).map(k => {
    const r = rows.filter(x => x.category === k)
    return { k, n: r.length, open: r.filter(x => !['done', 'closed'].includes(x.status)).length, sum: r.reduce((a, x) => a + Number(x.amount_after || 0), 0) }
  }), [rows])
  const shown = rows.filter(r => !cat || r.category === cat)

  async function submit(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    const { error } = await supabase.from('tracker_items').insert({
      category: form.category, building: form.building || null, unit: form.unit.trim() || null, title: form.title.trim(), description: form.description.trim() || null,
      engineer: form.engineer || null, amount_before: form.amount_before === '' ? null : Number(form.amount_before),
      po_number: form.po_number.trim() || null, pr_number: form.pr_number.trim() || null, invoice_number: form.invoice_number.trim() || null, notes: form.notes.trim() || null, created_by: user?.id,
    })
    setBusy(false)
    if (error) { setErr('خطأ: ' + error.message); return }
    setForm(null); load()
  }
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 8, marginBottom: 12 }}>
        {summary.map(x => (
          <button key={x.k} type="button" className="card card-pad" onClick={() => setCat(cat === x.k ? '' : x.k)} style={{ textAlign: 'center', cursor: 'pointer', outline: cat === x.k ? '2px solid var(--accent)' : 'none' }}>
            <div style={{ fontSize: 12 }}>{CAT[x.k]}</div><div style={{ fontWeight: 800, fontSize: 20 }}>{x.n}</div>
            <div className="muted" style={{ fontSize: 11 }}>{`مفتوح ${x.open} — ${fmt(x.sum)} ج.م`}</div>
          </button>
        ))}
      </div>
      {canWork && !form && <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={() => setForm(EMPTY)}>+ بند تراكر جديد</button>}
      {form && (
        <form className="card card-pad" onSubmit={submit} style={{ marginBottom: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            <div className="field"><label>النوع</label><select required value={form.category} onChange={s('category')}>{Object.keys(CAT).map(k => <option key={k} value={k}>{CAT[k]}</option>)}</select></div>
            <div className="field"><label>رقم العمارة / المبنى</label><select value={form.building} onChange={s('building')}><option value="">— اختار —</option>{buildings.map(b => <option key={b}>{b}</option>)}</select></div>
            <div className="field"><label>رقم الوحدة</label><input value={form.unit} onChange={s('unit')} /></div>
            <div className="field"><label>المهندس</label><select value={form.engineer} onChange={s('engineer')}><option value="">— اختار —</option>{staff.map(x => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select></div>
            <div className="field"><label>المبلغ قبل الضريبة</label><input type="number" min="0" step="any" value={form.amount_before} onChange={s('amount_before')} /></div>
            <div className="field"><label>رقم PR</label><input value={form.pr_number} onChange={s('pr_number')} /></div>
            <div className="field"><label>رقم PO</label><input value={form.po_number} onChange={s('po_number')} /></div>
            <div className="field"><label>رقم الفاتورة</label><input value={form.invoice_number} onChange={s('invoice_number')} /></div>
          </div>
          <div className="field"><label>العنوان</label><input required value={form.title} onChange={s('title')} /></div>
          <div className="field"><label>الوصف</label><textarea rows={2} value={form.description} onChange={s('description')} /></div>
          <div className="field"><label>ملاحظات</label><input value={form.notes} onChange={s('notes')} /></div>
          {err && <div style={{ color: 'var(--danger, #e5484d)', marginBottom: 8 }}>{err}</div>}
          <div style={{ display: 'flex', gap: 8 }}><button className="btn btn-primary" disabled={busy}>{busy ? 'بيتحفظ...' : 'حفظ'}</button><button type="button" className="btn btn-ghost" onClick={() => setForm(null)}>إلغاء</button></div>
        </form>
      )}
      {shown.length === 0 && <div className="card card-pad muted">مفيش بنود</div>}
      {shown.map(t => <TCard key={t.id} t={t} staff={staff} canWork={canWork} isAdmin={role === 'admin'} onChanged={load} />)}
    </div>
  )
}
