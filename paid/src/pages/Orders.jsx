import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, logAction } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { StageBadge, PaymentBadge, PriorityBadge, PRIORITY_OPTIONS } from '../components/Badges'
import { STAGE_LABELS, CUSTOMER_TYPES } from '../lib/roles'
import { refOf } from '../lib/orderRef'
import DebtTable from '../components/DebtTable'


export default function Orders() {
  const { profile } = useAuth()
  const canCreate = ['admin', 'fm_dispatcher'].includes(profile?.role)
  const [orders, setOrders] = useState([])
  const [specialties, setSpecialties] = useState([])
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState({ stage: '', specialty_id: '', q: '' })
  const [showForm, setShowForm] = useState(false)

  async function load() {
    setLoading(true)
    let q = supabase.from('orders').select('id, order_number, order_ref, unit_number, customer_name, priority, status, stage, payment_status, created_at, deadline_time, specialties(name), contractors(name)').order('created_at', { ascending: false })
    if (filters.stage) q = q.eq('stage', filters.stage)
    if (filters.specialty_id) q = q.eq('specialty_id', filters.specialty_id)
    const { data, error } = await q
    if (error) alert('خطأ في تحميل الطلبات: ' + error.message)
    let rows = data || []
    if (filters.q) {
      const term = filters.q.trim()
      rows = rows.filter(o => (o.order_ref || String(o.order_number)).toLowerCase().includes(term.toLowerCase()) || o.unit_number?.includes(term) || o.customer_name?.includes(term))
    }
    setOrders(rows)
    setLoading(false)
  }

  useEffect(() => { load() }, [filters])
  useEffect(() => { supabase.from('specialties').select('id, name').eq('active', true).order('name').then(({ data }) => setSpecialties(data || [])) }, [])

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>طلبات الخدمة المدفوعة</h1>
          <p>{orders.length} طلب مطابق للفلاتر الحالية</p>
        </div>
        {canCreate && <button className="btn btn-amber" onClick={() => setShowForm(true)}>+ طلب خدمة مدفوعة جديد</button>}
      </div>

      <div className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="form-grid cols-3">
          <div className="field" style={{ marginBottom: 0 }}>
            <label>المرحلة</label>
            <select value={filters.stage} onChange={e => setFilters({ ...filters, stage: e.target.value })}>
              <option value="">الكل</option>
              {Object.entries(STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>التخصص</label>
            <select value={filters.specialty_id} onChange={e => setFilters({ ...filters, specialty_id: e.target.value })}>
              <option value="">الكل</option>
              {specialties.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label>بحث (SR NO / الوحدة / العميل)</label>
            <input value={filters.q} onChange={e => setFilters({ ...filters, q: e.target.value })} placeholder="بحث..." />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>SR NO</th><th>الوحدة</th><th>العميل</th><th>التخصص</th><th>المقاول</th><th>الأولوية</th><th>المرحلة</th><th>تاريخ الإنشاء</th></tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={8} className="muted" style={{ padding: 20 }}>جارِ التحميل...</td></tr>}
              {!loading && orders.length === 0 && <tr><td colSpan={8}><div className="empty-state"><div className="icon">🗂️</div>لا توجد طلبات مطابقة</div></td></tr>}
              {orders.map(o => (
                <tr key={o.id} className="row-link">
                  <td><Link to={`/orders/${o.id}`} style={{ fontWeight: 700, color: 'var(--brand)' }}>{refOf(o)}</Link></td>
                  <td>{o.unit_number}</td>
                  <td>{o.customer_name}</td>
                  <td>{o.specialties?.name}</td>
                  <td>{o.contractors?.name || '—'}</td>
                  <td><PriorityBadge priority={o.priority} /></td>
                  <td><StageBadge stage={o.stage} status={o.status} /><PaymentBadge order={o} compact /></td>
                  <td className="muted">{new Date(o.created_at).toLocaleDateString('ar-EG')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showForm && <NewOrderModal onClose={() => setShowForm(false)} onCreated={() => { setShowForm(false); load() }} />}
    </div>
  )
}

function NewOrderModal({ onClose, onCreated }) {
  const { profile } = useAuth()
  const [specialties, setSpecialties] = useState([])
  const [allContractors, setAllContractors] = useState([])
  const [contractorSpecialties, setContractorSpecialties] = useState([])
  const [capacity, setCapacity] = useState(null)
  const [pasteText, setPasteText] = useState('')
  const [form, setForm] = useState({
    sr_no: '', unit_number: '', unit_stage: '', customer_name: '', customer_phone: '', customer_type: '',
    problem_description: '', contractor_id: '', specialty_id: '', priority: '2', debt_note: '',
    workers_required: 1,
  })
  const [saving, setSaving] = useState(false)
  const [debts, setDebts] = useState([])
  useEffect(() => {
    if (!form.unit_number) { setDebts([]); return }
    supabase.rpc('unit_debts_for', { p_unit: form.unit_number }).then(({ data }) => setDebts(Array.isArray(data) ? data : []))
  }, [form.unit_number])
  const hasDebt = debts.length > 0

  useEffect(() => {
    Promise.all([
      supabase.from('specialties').select('*').eq('active', true).order('name'),
      supabase.from('contractors').select('id, name').order('name'),
    ]).then(([{ data: sp }, { data: co }]) => {
      setSpecialties(sp || [])
      setAllContractors(co || [])
    })
  }, [])

  // لما المقاول يتغير، نجلب تخصصاته
  useEffect(() => {
    if (!form.contractor_id) { setContractorSpecialties([]); return }
    supabase.from('contractor_specialties').select('specialty_id, specialties(name)').eq('contractor_id', form.contractor_id)
      .then(({ data }) => setContractorSpecialties((data || []).map(cs => ({ id: cs.specialty_id, name: cs.specialties?.name }))))
  }, [form.contractor_id])

  // لو اختيار التخصص اتغير، نجيب الطاقة
  useEffect(() => {
    if (!form.specialty_id) { setCapacity(null); return }
    supabase.from('specialty_capacity').select('*').eq('specialty_id', form.specialty_id).single().then(({ data }) => setCapacity(data))
  }, [form.specialty_id])

  function parseTicketData(text) {
    const data = {}
    const lines = text.split('\n')
    for (const line of lines) {
      const match = line.match(/^\s*(.+?)\s*:\s*(.+)/)
      if (match) {
        data[match[1].trim().toLowerCase()] = match[2].trim()
      }
    }

    const newForm = { ...form }

    // ربط الحقول
    // رقم التذكرة: الرقم المكتوب جنب Case Number (حتى لو من غير نقطتين أو الرقم في السطر اللي بعده)
    const caseMatch = text.match(/(?:^|\n)\s*case\s*(?:number|no\.?|num|id|#)?\s*[:#\-]?\s*\n?\s*([A-Za-z0-9\-_\/]*\d[A-Za-z0-9\-_\/]*)/i)
    const sr = (caseMatch && caseMatch[1]) || data['sr no'] || data['sr_no'] || data['sr number'] || data['sr#'] || data['sr'] || data['ticket number'] || data['ticket no'] || data['ticket id'] || data['ticket']
    if (sr) newForm.sr_no = sr
    // رقم الوحدة بيتاخد من التذكرة بس، وبنشيل أي رموز غريبة
    const rawUnit = data['unit number'] || data['unit_number']
    if (rawUnit) newForm.unit_number = rawUnit.replace(/[^A-Za-z0-9\-_\/]/g, '').toUpperCase()
    if (data['customer name'] || data['customer_name']) newForm.customer_name = data['customer name'] || data['customer_name']
    if (data['customer mobile'] || data['customer_phone'] || data['customer phone']) {
      const phone = (data['customer mobile'] || data['customer_phone'] || data['customer phone'] || '').replace(/\s+/g, '').replace(/^(\d{12})\d+/, '$1')
      newForm.customer_phone = phone
    }
    if (data['description']) newForm.problem_description = data['description']

    // تحويل الأولوية
    if (data['priority']) {
      const p = data['priority'].toLowerCase()
      if (['1', 'p1', 'high', 'urgent', 'عاجل', 'مرتفع', 'critical', 'حرج'].includes(p)) newForm.priority = '1'
      else if (['3', 'p3', 'low', 'منخفض'].includes(p)) newForm.priority = '3'
      else newForm.priority = '2'
    }

    setForm(newForm)
    setPasteText('')
  }

  // التخصصات المتاحة: لو المقاول مختار نعرض تخصصاته، ولو ملوش تخصصات مسجلة نعرض الكل
  const availableSpecialties = form.contractor_id && contractorSpecialties.length > 0
    ? specialties.filter(s => contractorSpecialties.some(cs => cs.id === s.id))
    : specialties

  async function submit(e) {
    e.preventDefault()
    setSaving(true)

    // الموعد النهائي بيتحسب تلقائي في قاعدة البيانات من الأولوية
    // (يوم العمل = شيفت من 9 ص لـ 5 م، ومن غير الإجازات الرسمية)
    let durationMinutes = null
    if (form.specialty_id) {
      const specialty = specialties.find(s => s.id === form.specialty_id)
      durationMinutes = (form.priority === '1' ? specialty?.default_duration_urgent_minutes : specialty?.default_duration_normal_minutes) || null
    }

    const payload = {
      sr_no: form.sr_no.trim(),
      unit_number: form.unit_number,
      unit_stage: form.unit_stage,
      customer_name: form.customer_name,
      customer_phone: form.customer_phone.trim(),
      customer_type: form.customer_type,
      problem_description: form.problem_description,
      specialty_id: form.specialty_id || null,
      priority: form.priority,
      workers_required: form.specialty_id ? form.workers_required : 1,
      contractor_id: form.contractor_id || null,
      planned_duration_minutes: durationMinutes,
      created_by: profile.id,
      debt_note: hasDebt ? (form.debt_note || '').trim() : null,
    }
    const { data, error } = await supabase.from('orders').insert(payload).select().single()
    if (!error) {
      logAction(profile.id, 'order_created', { order_number: data.order_number }, data.id)
      // لو المقاول متحدد من الأول، الطلب يتبعت لـ Provider Dispatcher على طول
      if (form.contractor_id && !hasDebt) {
        const { error: sendError } = await supabase.rpc('order_action', {
          p_order_id: data.id, p_action: 'send_to_provider',
          p_data: { contractor_id: form.contractor_id, priority: form.priority },
        })
        if (sendError) alert('الطلب اتسجل بس ماتبعتش للمقاول: ' + sendError.message)
      }
      onCreated()
    } else {
      alert(error.code === '23505' ? 'SR NO ده مستخدم في طلب تاني' : 'خطأ: ' + error.message)
    }
    setSaving(false)
  }

  const noCapacity = capacity && capacity.available_workers <= 0

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 700 }}>
        <div className="modal-header"><h3>طلب خدمة مدفوعة جديد</h3><button className="modal-close" onClick={onClose}>×</button></div>
        <form onSubmit={submit}>
          <div className="modal-body">
            {/* لصق بيانات التذكرة */}
            <div className="card" style={{ marginBottom: 16, padding: 12, background: 'var(--bg)', border: '1px dashed var(--line)' }}>
              <label style={{ fontWeight: 600, fontSize: 13, marginBottom: 6, display: 'block' }}>📋 لصق بيانات التذكرة (اختياري)</label>
              <textarea
                rows={5}
                value={pasteText}
                onChange={e => setPasteText(e.target.value)}
                placeholder={'الصق نص التذكرة هنا...\nUnit Number : E1-B1-3-1\nCustomer Name : Ahmed\nCustomer mobile : 01505383333\nDescription : مشكلة في السباكة\nPriority : Medium\nCase Number : 123456'}
                style={{ width: '100%', fontFamily: 'monospace', fontSize: 12.5 }}
              />
              <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => parseTicketData(pasteText)} disabled={!pasteText.trim()}>🔍 تحليل البيانات وملء الحقول</button>
            </div>

            {/* بيانات الوحدة والعميل */}
            <div className="field"><label>SR NO (رقم التذكرة) *</label><input value={form.sr_no} onChange={e => setForm({ ...form, sr_no: e.target.value })} required placeholder="بيتسحب تلقائي من التذكرة المتلزقة" /></div>
            <div className="form-grid">
              <div className="field"><label>رقم الوحدة (من التذكرة بس)</label><input value={form.unit_number} readOnly required placeholder="بيتعبى لما تلصق التذكرة" style={{ background: 'var(--surface-2, #f3f4f6)', cursor: 'not-allowed' }} onKeyDown={e => e.preventDefault()} /></div>
              <div className="field"><label>مرحلة الوحدة (اختياري)</label><input value={form.unit_stage} onChange={e => setForm({ ...form, unit_stage: e.target.value })} /></div>
            </div>
            <div className="form-grid">
              <div className="field"><label>اسم العميل</label><input value={form.customer_name} onChange={e => setForm({ ...form, customer_name: e.target.value })} required /></div>
              <div className="field"><label>هاتف العميل</label><input type="tel" value={form.customer_phone} onChange={e => setForm({ ...form, customer_phone: e.target.value })} required /></div>
            </div>
            <div className="field">
              <label>صفة العميل</label>
              <select value={form.customer_type} onChange={e => setForm({ ...form, customer_type: e.target.value })} required>
                <option value="">اختار...</option>
                {Object.entries(CUSTOMER_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="field"><label>وصف المشكلة</label><textarea rows={3} value={form.problem_description} onChange={e => setForm({ ...form, problem_description: e.target.value })} required /></div>

            {hasDebt && (
              <>
                <DebtTable debts={debts} title="الوحدة دي عليها مديونية — الطلب هيتوقف لحد موافقة الأدمن" />
                <div className="field"><label>شرح الطلب للأدمن (مطلوب) *</label><textarea rows={3} value={form.debt_note || ''} onChange={e => setForm({ ...form, debt_note: e.target.value })} required placeholder="ليه الطلب ده محتاج يتنفذ رغم المديونية؟" /></div>
              </>
            )}

            {/* اختيار المقاول + الأولوية */}
            <div className="form-grid">
              <div className="field">
                <label>المقاول</label>
                <select value={form.contractor_id} onChange={e => setForm({ ...form, contractor_id: e.target.value, specialty_id: '' })}>
                  <option value="">بدون مقاول (يُسند لاحقاً)</option>
                  {allContractors.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label>الأولوية</label>
                <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })}>
                  {PRIORITY_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            </div>

            {/* التخصص + عدد العمال (اختياري) */}
            <div className="form-grid">
              <div className="field">
                <label>التخصص (اختياري)</label>
                <select value={form.specialty_id} onChange={e => setForm({ ...form, specialty_id: e.target.value })}>
                  <option value="">يحدده المقاول</option>
                  {availableSpecialties.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              {form.specialty_id && (
                <div className="field">
                  <label>عدد العمال المطلوب</label>
                  <input type="number" min={1} max={20} value={form.workers_required} onChange={e => setForm({ ...form, workers_required: Math.max(1, +e.target.value || 1) })} />
                </div>
              )}
            </div>
            {!form.specialty_id && (
              <div className="alert alert-info" style={{ fontSize: 13, marginBottom: 0 }}>ℹ️ لو سبت التخصص فاضي، الـ Provider Dispatcher هيحدده بعد ما يكلم العميل.</div>
            )}

            <div className="alert alert-info" style={{ fontSize: 13 }}>⏰ الموعد النهائي بيتحسب تلقائي من الأولوية بأيام العمل (اليوم = شيفت من 9 ص لـ 5 م)، ومن غير يوم الجمعة والإجازات الرسمية.</div>

            {/* تنبيه الطاقة */}
            {capacity && (
              noCapacity ? (
                <div className="alert alert-bad">⚠️ لا يوجد عمال متاحون حالياً في تخصص {capacity.specialty_name} لتنفيذ طلب جديد. الطلب هيتسجل عادي، بس مش هيتحدد ميعاد لحد ما يبقى فيه فني متاح.</div>
              ) : (
                <div className="alert alert-info">يوجد {capacity.available_workers} عامل متاح في تخصص {capacity.specialty_name}.</div>
              )
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>إلغاء</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'جارِ الحفظ...' : hasDebt ? '📨 إرسال لموافقة الأدمن' : form.contractor_id ? 'إنشاء وإرسال للمقاول' : 'إنشاء الطلب'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
