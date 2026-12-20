import React, { useEffect, useMemo, useState } from 'react'
import { COST_CENTERS } from '../lib/cases'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { WORKERS } from '../lib/roles'

const UOMS = ['قطعة', 'متر', 'كيلو', 'لتر', 'علبة', 'كيس', 'رول', 'طقم']
const KIND = { in: 'وارد', out: 'صادر', adjust: 'جرد' }
const EMPTY = { name: '', category: '', supplier: '', store: '', uom: 'قطعة', qty: '', unit_cost: '', min_qty: '', reorder_qty: '', notes: '' }
const num = v => (v === '' || v == null ? null : Number(v))
const fmt = v => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })
const statusOf = i => (Number(i.qty) <= 0 ? 'out' : Number(i.min_qty) > 0 && Number(i.qty) <= Number(i.min_qty) ? 'low' : 'ok')
const STATUS_LABEL = { ok: 'متوفر', low: 'ناقص', out: 'نفد' }
const STATUS_BADGE = { ok: 'done', low: 'pending', out: 'postponed' }

function MoveForm({ item, onDone }) {
  const [m, setM] = useState({ kind: 'in', qty: '', cost: '', supplier: item.supplier || '', reference: '', notes: '', building: '', unit: '', cost_center: '' })
  const [busy, setBusy] = useState(false)
  async function go(e) {
    e.preventDefault()
    setBusy(true)
    const { error } = await supabase.rpc('inv_move_ex', {
      p_item: item.id, p_kind: m.kind, p_qty: Number(m.qty), p_cost: num(m.cost),
      p_supplier: m.supplier, p_reference: m.reference, p_notes: m.notes,
      p_building: m.building || null, p_unit: m.unit || null, p_cost_center: m.cost_center || null,
    })
    setBusy(false)
    if (error) { alert('خطأ: ' + error.message); return }
    onDone()
  }
  const s = k => e => setM(x => ({ ...x, [k]: e.target.value }))
  return (
    <form onSubmit={go} style={{ marginTop: 10, borderTop: '1px solid rgba(var(--fg),.12)', paddingTop: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 10 }}>
        <div className="field"><label>نوع الحركة</label>
          <select value={m.kind} onChange={s('kind')}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label>{m.kind === 'adjust' ? 'الرصيد الجديد (بعد الجرد)' : 'الكمية'}</label>
          <input type="number" min="0" step="any" required value={m.qty} onChange={s('qty')} /></div>
        {m.kind === 'in' && <div className="field"><label>تكلفة الوحدة قبل الضريبة</label><input type="number" min="0" step="any" value={m.cost} onChange={s('cost')} /></div>}
        {m.kind === 'in' && <div className="field"><label>المورد</label><input value={m.supplier} onChange={s('supplier')} /></div>}
        {m.kind === 'out' && <div className="field"><label>المبنى</label><input value={m.building} onChange={s('building')} placeholder="مثال: A1" /></div>}
        {m.kind === 'out' && <div className="field"><label>الوحدة (اختياري)</label><input value={m.unit} onChange={s('unit')} /></div>}
        {m.kind === 'out' && <div className="field"><label>مركز التكلفة</label><select value={m.cost_center} onChange={s('cost_center')}><option value="">— اختار —</option>{COST_CENTERS.map(c => <option key={c}>{c}</option>)}</select></div>}
        <div className="field"><label>مرجع (أمر شراء / شغلانة / مبنى)</label><input value={m.reference} onChange={s('reference')} /></div>
        <div className="field"><label>ملاحظة</label><input value={m.notes} onChange={s('notes')} /></div>
      </div>
      <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'بيتحفظ...' : 'حفظ الحركة'}</button>
    </form>
  )
}

function Ledger() {
  const [rows, setRows] = useState([])
  useEffect(() => {
    supabase.from('inv_moves').select('*, inv_items(name, uom)').order('created_at', { ascending: false }).limit(150).then(({ data }) => setRows(data || []))
  }, [])
  if (!rows.length) return <div className="card card-pad muted">لسه مفيش حركات</div>
  return rows.map(r => (
    <div key={r.id} className="card card-pad" style={{ marginBottom: 6, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
      <div><b>{r.inv_items?.name}</b> — {KIND[r.kind]} {fmt(r.qty)} {r.inv_items?.uom}
        <span className="muted" style={{ fontSize: 12 }}> — الرصيد بعدها: {fmt(r.balance_after)}{r.building ? ` — على ${r.building}${r.unit ? ' ' + r.unit : ''}` : ''}{r.cost_center ? ` — ${r.cost_center}` : ''}{r.supplier ? ` — ${r.supplier}` : ''}{r.reference ? ` — ${r.reference}` : ''}{r.notes ? ` — ${r.notes}` : ''}</span></div>
      <span className="muted" style={{ fontSize: 12 }} dir="ltr">{String(r.created_at).slice(0, 16).replace('T', ' ')}</span>
    </div>
  ))
}

export default function Inventory() {
  const { role } = useAuth()
  const can = WORKERS.includes(role)
  const [items, setItems] = useState([])
  const [view, setView] = useState('items')
  const [form, setForm] = useState(null)       // null = مقفول، {} = صنف جديد/تعديل
  const [editId, setEditId] = useState(null)
  const [moveFor, setMoveFor] = useState(null)
  const [fst, setFst] = useState('')
  const [fcat, setFcat] = useState('')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function load() {
    const { data } = await supabase.from('inv_items').select('*').eq('active', true).order('name')
    setItems(data || [])
  }
  useEffect(() => { load() }, [])

  const cats = useMemo(() => [...new Set(items.map(i => i.category))].sort(), [items])
  const shown = items.filter(i =>
    (!fst || statusOf(i) === fst) && (!fcat || i.category === fcat) &&
    (!q || [i.name, i.category, i.supplier, i.store].some(x => (x || '').includes(q))))
  const value = items.reduce((a, i) => a + Number(i.qty) * Number(i.unit_cost || 0), 0)
  const low = items.filter(i => statusOf(i) === 'low').length
  const out = items.filter(i => statusOf(i) === 'out').length

  const s = k => e => setForm(f => ({ ...f, [k]: e.target.value }))
  function openNew() { setEditId(null); setForm(EMPTY); setErr('') }
  function openEdit(i) {
    setEditId(i.id); setErr('')
    setForm({ name: i.name, category: i.category, supplier: i.supplier || '', store: i.store || '', uom: i.uom, qty: i.qty, unit_cost: i.unit_cost ?? '', min_qty: i.min_qty ?? '', reorder_qty: i.reorder_qty ?? '', notes: i.notes || '' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  async function save(e) {
    e.preventDefault(); setErr(''); setBusy(true)
    const body = {
      name: form.name.trim(), category: form.category.trim(), supplier: form.supplier.trim() || null, store: form.store.trim() || null,
      uom: form.uom, unit_cost: num(form.unit_cost), min_qty: num(form.min_qty) ?? 0, reorder_qty: num(form.reorder_qty), notes: form.notes.trim() || null,
    }
    if (!editId) body.qty = num(form.qty) ?? 0     // الرصيد بيتعدل بحركة جرد بعد كده
    const { error } = editId ? await supabase.from('inv_items').update(body).eq('id', editId) : await supabase.from('inv_items').insert(body)
    setBusy(false)
    if (error) { setErr('خطأ: ' + error.message); return }
    setForm(null); setEditId(null); load()
  }
  async function remove(i) {
    if (!confirm(`تمسح الصنف «${i.name}» وكل حركاته؟`)) return
    const { error } = await supabase.from('inv_items').delete().eq('id', i.id)
    if (error) { alert('خطأ: ' + error.message); return }
    load()
  }

  return (
    <div>
      <div className="page-header"><div><h1>حركة المستهلكات</h1><p>الأصناف والوارد والصادر وتنبيه النقص</p></div></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <span className="badge pending">الأصناف: {items.length}</span>
        <span className="badge done">قيمة المخزون: {fmt(value)} ج.م</span>
        <span className="badge pending">ناقص: {low}</span>
        <span className="badge postponed">نفد: {out}</span>
      </div>
      <div className="tabs" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <button type="button" className={view === 'items' ? 'active' : ''} onClick={() => setView('items')}>الأصناف</button>
        <button type="button" className={view === 'ledger' ? 'active' : ''} onClick={() => setView('ledger')}>سجل الحركة</button>
      </div>

      {view === 'ledger' ? <Ledger /> : (
        <>
          {can && !form && <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={openNew}>+ صنف جديد</button>}
          {form && (
            <form className="card card-pad" onSubmit={save} style={{ marginBottom: 16 }}>
              <div style={{ fontWeight: 800, marginBottom: 10 }}>{editId ? 'تعديل صنف' : 'صنف جديد'}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
                <div className="field"><label>اسم الصنف</label><input required value={form.name} onChange={s('name')} /></div>
                <div className="field"><label>الفئة</label><input required list="inv-cats" value={form.category} onChange={s('category')} placeholder="مثال: كهرباء، سباكة" />
                  <datalist id="inv-cats">{cats.map(c => <option key={c} value={c} />)}</datalist></div>
                <div className="field"><label>المورد</label><input value={form.supplier} onChange={s('supplier')} /></div>
                <div className="field"><label>المخزن / المبنى</label><input value={form.store} onChange={s('store')} /></div>
                <div className="field"><label>الوحدة</label><select value={form.uom} onChange={s('uom')}>{UOMS.map(u => <option key={u}>{u}</option>)}</select></div>
                {!editId && <div className="field"><label>الرصيد الافتتاحي</label><input type="number" min="0" step="any" required value={form.qty} onChange={s('qty')} /></div>}
                <div className="field"><label>تكلفة الوحدة قبل الضريبة</label><input type="number" min="0" step="any" value={form.unit_cost} onChange={s('unit_cost')} /></div>
                <div className="field"><label>الحد الأدنى (تنبيه عنده أو أقل)</label><input type="number" min="0" step="any" value={form.min_qty} onChange={s('min_qty')} /></div>
                <div className="field"><label>كمية إعادة الطلب</label><input type="number" min="0" step="any" value={form.reorder_qty} onChange={s('reorder_qty')} /></div>
              </div>
              <div className="field"><label>ملاحظات</label><input value={form.notes} onChange={s('notes')} /></div>
              {editId && <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>لتعديل الرصيد استخدم «حركة» ← جرد.</div>}
              {err && <div style={{ color: 'var(--danger, #e5484d)', marginBottom: 8 }}>{err}</div>}
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-primary" disabled={busy}>{busy ? 'بيتحفظ...' : 'حفظ الصنف'}</button>
                <button type="button" className="btn btn-ghost" onClick={() => { setForm(null); setEditId(null) }}>إلغاء</button>
              </div>
            </form>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            {[['', 'الكل'], ['ok', 'متوفر'], ['low', 'ناقص'], ['out', 'نفد']].map(([k, l]) =>
              <button key={k} className={'btn btn-sm ' + (fst === k ? 'btn-primary' : 'btn-ghost')} onClick={() => setFst(k)}>{l}</button>)}
            <select value={fcat} onChange={e => setFcat(e.target.value)} style={{ width: 150 }}>
              <option value="">كل الفئات</option>{cats.map(c => <option key={c}>{c}</option>)}
            </select>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="بحث: صنف / فئة / مورد" style={{ maxWidth: 220 }} />
          </div>
          {shown.length === 0 && <div className="card card-pad muted">لسه مفيش أصناف</div>}
          {shown.map(i => {
            const st = statusOf(i)
            return (
              <div key={i.id} className="card card-pad" style={{ marginBottom: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ fontWeight: 800 }}>{i.name} <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>— {i.category}</span></div>
                  <span className={'badge ' + STATUS_BADGE[st]}>{STATUS_LABEL[st]}</span>
                </div>
                <div style={{ marginTop: 4 }}>الرصيد: <b>{fmt(i.qty)} {i.uom}</b> <span className="muted" style={{ fontSize: 13 }}>(الحد الأدنى {fmt(i.min_qty)})</span></div>
                <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                  {i.supplier ? `المورد: ${i.supplier} — ` : ''}{i.store ? `المخزن: ${i.store} — ` : ''}
                  {i.unit_cost != null ? `تكلفة الوحدة: ${fmt(i.unit_cost)} — القيمة: ${fmt(Number(i.qty) * Number(i.unit_cost))}` : 'بدون تكلفة'}
                </div>
                {can && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                    <button className="btn btn-primary btn-sm" onClick={() => setMoveFor(moveFor === i.id ? null : i.id)}>{moveFor === i.id ? 'إلغاء' : 'حركة'}</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => openEdit(i)}>تعديل</button>
                    {role === 'admin' && <button className="btn btn-ghost btn-sm" onClick={() => remove(i)}>حذف</button>}
                  </div>
                )}
                {moveFor === i.id && <MoveForm item={i} onDone={() => { setMoveFor(null); load() }} />}
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}
