import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, logAction } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { StageBadge } from '../components/Badges'
import { CUSTOMER_TYPES, STAGE_LABELS } from '../lib/roles'
import { downloadCsv, fetchAll } from '../lib/exportCsv'
import { refOf } from '../lib/orderRef'

const unitKey = u => (u || '').trim().toUpperCase()

export default function Units() {
  const { profile } = useAuth()
  const canEdit = ['admin', 'fm_dispatcher'].includes(profile?.role)
  const [q, setQ] = useState('')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState({})
  const [editing, setEditing] = useState(null)
  const [reload, setReload] = useState(0)
  const [exporting, setExporting] = useState(false)

  // تقرير سجل الوحدات الكامل (كل الوحدات مهما كان البحث)
  async function exportReport() {
    setExporting(true)
    try {
      const all = await fetchAll(() => supabase.from('orders')
        .select('order_number, order_ref, unit_number, customer_name, customer_phone, customer_type, problem_description, diagnosis, stage, estimated_cost, payment_status, created_at, specialties(name), contractors(name)')
        .order('unit_number').order('created_at', { ascending: false }))
      downloadCsv(`unit-history-${new Date().toISOString().slice(0, 10)}.csv`,
        ['الوحدة', 'العميل', 'الهاتف', 'الصفة', 'SR NO', 'تاريخ الطلب', 'التخصص', 'المقاول', 'وصف المشكلة', 'التشخيص', 'المرحلة', 'حالة الدفع', 'التكلفة'],
        all.map(o => [o.unit_number, o.customer_name, o.customer_phone, CUSTOMER_TYPES[o.customer_type] || '', refOf(o), new Date(o.created_at).toLocaleDateString('en-GB'),
          o.specialties?.name, o.contractors?.name, o.problem_description, o.diagnosis, STAGE_LABELS[o.stage] || o.stage, o.payment_status === 'paid' ? 'مدفوع' : o.payment_status === 'not_required' ? 'مفيش دفع' : 'غير مدفوع', o.estimated_cost]))
    } catch (e) { alert('خطأ: ' + e.message) }
    setExporting(false)
  }

  useEffect(() => {
    let stale = false
    const timer = setTimeout(async () => {
      setLoading(true)
      let query = supabase.from('orders')
        .select('id, order_number, order_ref, unit_number, customer_name, customer_phone, customer_type, problem_description, diagnosis, stage, status, estimated_cost, created_at, specialties(name), contractors(name)')
        .order('created_at', { ascending: false }).limit(1000)
      const term = q.trim().replace(/[\\%_]/g, '\\$&')
      if (term) query = query.ilike('unit_number', `%${term}%`)
      const { data, error } = await query
      if (stale) return
      if (error) alert('خطأ في تحميل السجل: ' + error.message)
      setRows(data || [])
      setLoading(false)
    }, 300)
    return () => { stale = true; clearTimeout(timer) }
  }, [q, reload])

  // الشجرة: الوحدة ← العميل (مالك/مستأجر) ← طلباته
  const units = new Map()
  for (const o of rows) {
    const key = unitKey(o.unit_number)
    if (!units.has(key)) units.set(key, { key, count: 0, people: new Map() })
    const unit = units.get(key)
    unit.count += 1
    const who = [o.customer_name, o.customer_phone, o.customer_type].join('|')
    if (!unit.people.has(who)) unit.people.set(who, { who, name: o.customer_name, phone: o.customer_phone, type: o.customer_type, orders: [] })
    unit.people.get(who).orders.push(o)
  }
  const list = [...units.values()]

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>سجل الوحدات</h1>
          <p>تاريخ كل وحدة: العملاء وطلباتهم</p>
        </div>
        <button className="btn btn-primary" disabled={exporting} onClick={exportReport}>{exporting ? 'جارِ التجهيز...' : '⬇ تصدير تقرير سجل الوحدات'}</button>
      </div>

      <div className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="field" style={{ marginBottom: 0 }}>
          <label>بحث برقم الوحدة</label>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="E1-B1-3-1" />
        </div>
      </div>

      {loading && <div className="muted" style={{ padding: 20 }}>جارِ التحميل...</div>}
      {!loading && list.length === 0 && <div className="card"><div className="empty-state"><div className="icon">🏠</div>لا توجد وحدات مطابقة</div></div>}

      {!loading && list.map(u => {
        const isOpen = open[u.key] ?? list.length === 1
        return (
          <div className="card card-pad" key={u.key} style={{ marginBottom: 12 }}>
            <button type="button" className="btn btn-ghost" style={{ width: '100%', justifyContent: 'space-between' }}
              aria-expanded={isOpen} onClick={() => setOpen({ ...open, [u.key]: !isOpen })}>
              <b>{isOpen ? '▾' : '◂'} 🏠 <span dir="ltr">{u.key}</span></b>
              <span className="muted">{u.count} طلب</span>
            </button>

            {isOpen && [...u.people.values()].map(p => (
              <div key={p.who} style={{ marginTop: 12, marginInlineStart: 14, paddingInlineStart: 14, borderInlineStart: '2px solid var(--line)' }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <b>👤 {p.name}</b>
                  <span className="badge">{CUSTOMER_TYPES[p.type] || 'غير محدد'}</span>
                  <span className="muted" dir="ltr">{p.phone || '—'}</span>
                </div>
                {p.orders.map(o => (
                  <div key={o.id} style={{ marginTop: 8, marginInlineStart: 14, paddingInlineStart: 14, borderInlineStart: '2px solid var(--line)', fontSize: 13.5 }}>
                    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                      <Link to={`/orders/${o.id}`} style={{ fontWeight: 700, color: 'var(--brand)' }}>{refOf(o)}</Link>
                      <span className="muted">{new Date(o.created_at).toLocaleDateString('ar-EG')}</span>
                      <StageBadge stage={o.stage} status={o.status} />
                      {canEdit && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(o)}>✏️ تعديل</button>}
                    </div>
                    <div>{o.specialties?.name || '—'} · {o.problem_description}</div>
                    {o.diagnosis && <div className="muted">التشخيص: {o.diagnosis}</div>}
                    <div className="muted">المقاول: {o.contractors?.name || '—'}{o.estimated_cost != null && <> · التكلفة: {Number(o.estimated_cost).toLocaleString('ar-EG')} ج.م</>}</div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )
      })}

      {editing && <EditRecord order={editing} actorId={profile.id} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReload(n => n + 1) }} />}
    </div>
  )
}

function EditRecord({ order, actorId, onClose, onSaved }) {
  const [form, setForm] = useState({
    unit_number: order.unit_number || '', customer_name: order.customer_name || '',
    customer_phone: order.customer_phone || '', customer_type: order.customer_type || '',
  })
  const [saving, setSaving] = useState(false)
  const set = k => e => setForm({ ...form, [k]: e.target.value })

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    const { error } = await supabase.rpc('unit_history_edit', { p_order_id: order.id, p_data: form })
    setSaving(false)
    if (error) return alert('خطأ: ' + error.message)
    logAction(actorId, 'unit_history_updated', form, order.id)
    onSaved()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header"><h3>تعديل السجل — طلب {refOf(order)}</h3><button type="button" className="modal-close" onClick={onClose}>×</button></div>
        <form onSubmit={save}>
          <div className="modal-body">
            <div className="field"><label>رقم الوحدة</label><input value={form.unit_number} onChange={set('unit_number')} required /></div>
            <div className="field"><label>اسم العميل</label><input value={form.customer_name} onChange={set('customer_name')} required /></div>
            <div className="field"><label>هاتف العميل</label><input value={form.customer_phone} onChange={set('customer_phone')} /></div>
            <div className="field">
              <label>صفة العميل</label>
              <select value={form.customer_type} onChange={set('customer_type')}>
                <option value="">غير محدد</option>
                {Object.entries(CUSTOMER_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>إلغاء</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'جارِ الحفظ...' : 'حفظ'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
