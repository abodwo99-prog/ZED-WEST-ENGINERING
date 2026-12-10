import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, logAction, sendNotification } from '../lib/supabaseClient'
import { useAuth } from '../context/AuthContext'
import { StatusBadge, PriorityBadge, STATUS_LABELS } from '../components/Badges'

const STATUS_OPTIONS = ['new', 'assigned', 'scheduled', 'awaiting_workers', 'in_progress', 'stopped', 'completed', 'overdue']

export default function Orders() {
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const [orders, setOrders] = useState([])
  const [specialties, setSpecialties] = useState([])
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState({ status: '', specialty_id: '', q: '' })
  const [showForm, setShowForm] = useState(false)

  async function load() {
    setLoading(true)
    let q = supabase.from('orders').select('id, order_number, unit_number, customer_name, priority, status, created_at, deadline_time, specialties(name), contractors(name)').order('created_at', { ascending: false })
    if (filters.status) q = q.eq('status', filters.status)
    if (filters.specialty_id) q = q.eq('specialty_id', filters.specialty_id)
    const { data } = await q
    let rows = data || []
    if (filters.q) {
      const term = filters.q.trim()
      rows = rows.filter(o => String(o.order_number).includes(term) || o.unit_number?.includes(term) || o.customer_name?.includes(term))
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
          <h1>طلبات الإصلاح</h1>
          <p>{orders.length} طلب مطابق للفلاتر الحالية</p>
        </div>
        {isAdmin && <button className="btn btn-amber" onClick={() => setShowForm(true)}>+ طلب إصلاح جديد</button>}
      </div>

      <div className="card card-pad" style={{ marginBottom: 16 }}>
        <div className="form-grid cols-3">
          <div className="field" style={{ marginBottom: 0 }}>
            <label>الحالة</label>
            <select value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })}>
              <option value="">الكل</option>
              {STATUS_OPTIONS.map(s => <option key={s} value={s}>{STATUS_LABELS[s] || s}</option>)}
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
            <label>بحث (رقم الطلب / الوحدة / العميل)</label>
            <input value={filters.q} onChange={e => setFilters({ ...filters, q: e.target.value })} placeholder="بحث..." />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>رقم</th><th>الوحدة</th><th>العميل</th><th>التخصص</th><th>المقاول</th><th>الأولوية</th><th>الحالة</th><th>تاريخ الإنشاء</th></tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={8} className="muted" style={{ padding: 20 }}>جارِ التحميل...</td></tr>}
              {!loading && orders.length === 0 && <tr><td colSpan={8}><div className="empty-state"><div className="icon">🗂️</div>لا توجد طلبات مطابقة</div></td></tr>}
              {orders.map(o => (
                <tr key={o.id} className="row-link">
                  <td><Link to={`/orders/${o.id}`} style={{ fontWeight: 700, color: 'var(--brand)' }}>#{o.order_number}</Link></td>
                  <td>{o.unit_number}</td>
                  <td>{o.customer_name}</td>
                  <td>{o.specialties?.name}</td>
                  <td>{o.contractors?.name || '—'}</td>
                  <td><PriorityBadge priority={o.priority} /></td>
                  <td><StatusBadge status={o.status} /></td>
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
  const isAdmin = profile?.role === 'admin'
  const [specialties, setSpecialties] = useState([])
  const [allContractors, setAllContractors] = useState([])
  const [contractorSpecialties, setContractorSpecialties] = useState([])
  const [capacity, setCapacity] = useState(null)
  const [pasteText, setPasteText] = useState('')
  const [form, setForm] = useState({
    unit_number: '', unit_stage: '', customer_name: '', customer_phone: '',
    problem_description: '', contractor_id: '', specialty_id: '', priority: 'normal',
    workers_required: 1, deadline_time: '',
  })
  const [saving, setSaving] = useState(false)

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
    if (data['unit number'] || data['unit_number']) newForm.unit_number = data['unit number'] || data['unit_number']
    if (data['customer name'] || data['customer_name']) newForm.customer_name = data['customer name'] || data['customer_name']
    if (data['customer mobile'] || data['customer_phone'] || data['customer phone']) {
      const phone = (data['customer mobile'] || data['customer_phone'] || data['customer phone'] || '').replace(/\s+/g, '').replace(/^(\d{12})\d+/, '$1')
      newForm.customer_phone = phone
    }
    if (data['description']) newForm.problem_description = data['description']

    // تحويل الأولوية
    if (data['priority']) {
      const p = data['priority'].toLowerCase()
      if (['high', 'urgent', 'عاجل', 'مرتفع', 'critical', 'حرج'].includes(p)) newForm.priority = 'urgent'
      else if (['low', 'منخفض'].includes(p)) newForm.priority = 'normal'
      else if (['medium', 'متوسط'].includes(p)) newForm.priority = 'normal'
      else newForm.priority = 'normal'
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

    // حساب الموعد النهائي
    let deadline = null
    let durationMinutes = null
    if (form.deadline_time) {
      deadline = new Date(form.deadline_time).toISOString()
      durationMinutes = Math.round((new Date(form.deadline_time) - new Date()) / 60000)
    } else if (form.specialty_id) {
      const specialty = specialties.find(s => s.id === form.specialty_id)
      durationMinutes = form.priority === 'urgent' ? specialty?.default_duration_urgent_minutes : specialty?.default_duration_normal_minutes
      const startTime = new Date()
      deadline = new Date(startTime.getTime() + (durationMinutes || 480) * 60000).toISOString()
    }

    const payload = {
      unit_number: form.unit_number,
      unit_stage: form.unit_stage,
      customer_name: form.customer_name,
      customer_phone: form.customer_phone,
      problem_description: form.problem_description,
      specialty_id: form.specialty_id || null,
      priority: form.priority,
      workers_required: form.specialty_id ? form.workers_required : 1,
      contractor_id: form.contractor_id || null,
      status: form.contractor_id ? 'assigned' : 'new',
      planned_duration_minutes: durationMinutes,
      start_time: deadline ? new Date().toISOString() : null,
      deadline_time: deadline || null,
      created_by: profile.id,
    }
    const { data, error } = await supabase.from('orders').insert(payload).select().single()
    if (!error) {
      logAction(profile.id, 'order_created', { order_number: data.order_number }, data.id)
      if (form.contractor_id) {
        logAction(profile.id, 'order_assigned_to_contractor', { contractor_id: form.contractor_id }, data.id)
        const [{ data: cp }, { data: cd }] = await Promise.all([
          supabase.from('profiles').select('id, phone').eq('contractor_id', form.contractor_id).eq('role', 'contractor').single(),
          supabase.from('contractors').select('phone').eq('id', form.contractor_id).single(),
        ])
        const contractorPhone = cp?.phone || cd?.phone
        if (cp) sendNotification(cp.id, `📋 طلب جديد #${data.order_number} (${form.unit_number}) مُسند إليك. يرجى المعاينة الميدانية.`, data.id, 'order_assigned', contractorPhone)
      }
      onCreated()
    } else {
      alert('خطأ: ' + error.message)
    }
    setSaving(false)
  }

  const noCapacity = capacity && capacity.available_workers <= 0

  // تاريخ ووقت للـ deadline input
  const now = new Date()
  const minDatetime = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}T${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 700 }}>
        <div className="modal-header"><h3>طلب إصلاح جديد</h3><button className="modal-close" onClick={onClose}>×</button></div>
        <form onSubmit={submit}>
          <div className="modal-body">
            {/* لصق بيانات التذكرة */}
            <div className="card" style={{ marginBottom: 16, padding: 12, background: 'var(--bg)', border: '1px dashed var(--line)' }}>
              <label style={{ fontWeight: 600, fontSize: 13, marginBottom: 6, display: 'block' }}>📋 لصق بيانات التذكرة (اختياري)</label>
              <textarea
                rows={5}
                value={pasteText}
                onChange={e => setPasteText(e.target.value)}
                placeholder={'الصق نص التذكرة هنا...\nUnit Number : E1-B1-3-1\nCustomer Name : Ahmed\nCustomer mobile : 01505383333\nDescription : مشكلة في السباكة\nPriority : Medium'}
                style={{ width: '100%', fontFamily: 'monospace', fontSize: 12.5 }}
              />
              <button type="button" className="btn btn-ghost btn-sm" style={{ marginTop: 6 }} onClick={() => parseTicketData(pasteText)} disabled={!pasteText.trim()}>🔍 تحليل البيانات وملء الحقول</button>
            </div>

            {/* بيانات الوحدة والعميل */}
            <div className="form-grid">
              <div className="field"><label>رقم الوحدة</label><input value={form.unit_number} onChange={e => setForm({ ...form, unit_number: e.target.value })} required /></div>
              <div className="field"><label>مرحلة الوحدة (اختياري)</label><input value={form.unit_stage} onChange={e => setForm({ ...form, unit_stage: e.target.value })} /></div>
            </div>
            <div className="form-grid">
              <div className="field"><label>اسم العميل</label><input value={form.customer_name} onChange={e => setForm({ ...form, customer_name: e.target.value })} required /></div>
              <div className="field"><label>هاتف العميل (اختياري)</label><input value={form.customer_phone} onChange={e => setForm({ ...form, customer_phone: e.target.value })} /></div>
            </div>
            <div className="field"><label>وصف المشكلة</label><textarea rows={3} value={form.problem_description} onChange={e => setForm({ ...form, problem_description: e.target.value })} required /></div>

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
                  <option value="normal">عادي</option>
                  <option value="urgent">عاجل</option>
                </select>
              </div>
            </div>

            {/* التخصص + عدد العمال (اختياري) */}
            <div className="form-grid">
              <div className="field">
                <label>التخصص (اختياري)</label>
                <select value={form.specialty_id} onChange={e => setForm({ ...form, specialty_id: e.target.value })}>
                  <option value="">يحدده المقاول في المعاينة</option>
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
              <div className="alert alert-info" style={{ fontSize: 13, marginBottom: 0 }}>ℹ️ لو سبت التخصص فاضي، المقاول هيحدده هو وعدد العمال أثناء المعاينة الميدانية.</div>
            )}

            {/* الموعد النهائي - الأدمن بس يقدر يحدده */}
            {isAdmin && (
              <div className="field">
                <label>⏰ الموعد النهائي للطلب (اختياري — لو مش محدد هيتحسب تلقائي من التخصص)</label>
                <input type="datetime-local" value={form.deadline_time} min={minDatetime}
                  onChange={e => setForm({ ...form, deadline_time: e.target.value })} />
              </div>
            )}

            {/* تنبيه الطاقة */}
            {capacity && (
              noCapacity ? (
                <div className="alert alert-bad">⚠️ لا يوجد عمال متاحون حالياً في تخصص {capacity.specialty_name} لتنفيذ طلب جديد. سيُنشأ الطلب وسيظهر "في انتظار العمال".</div>
              ) : (
                <div className="alert alert-info">يوجد {capacity.available_workers} عامل متاح في تخصص {capacity.specialty_name}.</div>
              )
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-ghost" onClick={onClose}>إلغاء</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'جارِ الحفظ...' : 'إنشاء الطلب'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
